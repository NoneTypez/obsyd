//! Bitcoin keys (N03, ADR 0054). The private key is the same secp256k1 number as an EVM key (`evm.rs` holds the
//! curve); this module reads and writes it as a WIF line and gives out only the compressed public key and its
//! HASH160, the 20 bytes of a P2WPKH address. `sha2` and `ripemd` stay in the vault (T00f).

use std::fmt;

use ripemd::Ripemd160;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use super::evm::EvmKey;
use super::secret::KeyBytes;
use super::{
    Clock, PasswordInput, RevealedText, SecretId, SecretKind, SecretStore, Vault, VaultError,
    base58, ct_eq,
};

const MAINNET: u8 = 0x80;
const TESTNET: u8 = 0xef;
const COMPRESSED: u8 = 0x01;
/// The longest WIF, 38 bytes, is 52 base58 characters; a longer word is not decoded.
const WIF_LONGEST: usize = 52;

/// A compressed secp256k1 public key, `02|03 ‖ x`. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BitcoinPublicKey([u8; 33]);

impl BitcoinPublicKey {
    pub fn as_bytes(&self) -> &[u8; 33] {
        &self.0
    }
}

/// `RIPEMD-160(SHA-256(compressed public key))`: the witness program of a P2WPKH address. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BitcoinKeyHash([u8; 20]);

impl BitcoinKeyHash {
    pub fn as_bytes(&self) -> &[u8; 20] {
        &self.0
    }
}

/// Why a line is not a Bitcoin private key. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BitcoinKeyRefusal {
    /// Not base58, a wrong length, version or flag byte, or a wrong checksum.
    Format,
    /// Zero or not below the order of the curve.
    OutOfRange,
    /// A key of the test network (version 0xEF): the core holds mainnet keys only.
    Testnet,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct BitcoinKey(EvmKey);

impl fmt::Debug for BitcoinKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("BitcoinKey(<redacted>)")
    }
}

/// `RIPEMD-160(SHA-256(compressed public key))`: the 20 bytes of a P2WPKH program (N03) and of a Cosmos account
/// address (N06).
pub(super) fn hash160(public_key: &[u8; 33]) -> [u8; 20] {
    let digest = Ripemd160::digest(Sha256::digest(public_key));
    let mut hash = [0u8; 20];
    hash.copy_from_slice(&digest);
    hash
}

/// The first four bytes of double SHA-256.
fn checksum(payload: &[u8]) -> [u8; 4] {
    let digest = Sha256::digest(Sha256::digest(payload));
    [digest[0], digest[1], digest[2], digest[3]]
}

impl BitcoinKey {
    /// A fresh key from the system generator.
    pub fn generate() -> Result<Self, VaultError> {
        EvmKey::generate().map(Self)
    }

    /// One line of an import: a mainnet WIF, compressed (`K…`/`L…`) or not (`5…`), spaces around ignored.
    pub fn parse_wif(line: &str) -> Result<Self, BitcoinKeyRefusal> {
        let text = line.trim();
        if text.is_empty() || text.len() > WIF_LONGEST {
            return Err(BitcoinKeyRefusal::Format);
        }
        let bytes = base58::decode(text).ok_or(BitcoinKeyRefusal::Format)?;
        if !matches!(bytes.len(), 37 | 38) {
            return Err(BitcoinKeyRefusal::Format);
        }
        let (payload, sum) = bytes.split_at(bytes.len() - 4);
        let flag_ok = payload.len() == 33 || payload[33] == COMPRESSED;
        if !ct_eq(&checksum(payload), sum) || !flag_ok {
            return Err(BitcoinKeyRefusal::Format);
        }
        match payload[0] {
            MAINNET => {}
            TESTNET => return Err(BitcoinKeyRefusal::Testnet),
            _ => return Err(BitcoinKeyRefusal::Format),
        }
        let mut key = Zeroizing::new(KeyBytes([0; 32]));
        key.0.copy_from_slice(&payload[1..33]);
        EvmKey::from_key(key)
            .map(Self)
            .ok_or(BitcoinKeyRefusal::OutOfRange)
    }

    pub fn public_key(&self) -> BitcoinPublicKey {
        BitcoinPublicKey(self.0.compressed_public_key())
    }

    pub fn key_hash(&self) -> BitcoinKeyHash {
        BitcoinKeyHash(hash160(self.public_key().as_bytes()))
    }

    /// The compressed mainnet WIF: the form «Show key» gives and wallets take.
    pub fn to_wif(&self) -> Zeroizing<String> {
        let mut payload = Zeroizing::new(Vec::with_capacity(38));
        payload.push(MAINNET);
        payload.extend_from_slice(self.0.bytes());
        payload.push(COMPRESSED);
        let sum = checksum(&payload);
        payload.extend_from_slice(&sum);
        base58::encode(&payload)
    }
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the key as a private-key record (kind 1), like an EVM key; the key is wiped when this returns.
    pub fn put_bitcoin_key(&mut self, key: BitcoinKey) -> Result<SecretId, VaultError> {
        self.put_evm_key(key.0)
    }

    /// The key hash of a stored Bitcoin key; the private key is decrypted, used and wiped inside the vault.
    pub fn bitcoin_key_hash(&mut self, id: SecretId) -> Result<BitcoinKeyHash, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(BitcoinKey(EvmKey::from_record(&plain)?).key_hash())
    }

    /// «Show key» of a Bitcoin wallet (N03): the password again, then the compressed mainnet WIF, visible for the
    /// time of a private key.
    pub fn reveal_bitcoin_key(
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
        let key = BitcoinKey(EvmKey::from_record(&revealed.value)?);
        Ok(RevealedText {
            value: key.to_wif(),
            hide_after_ms: revealed.hide_after_ms,
        })
    }
}
