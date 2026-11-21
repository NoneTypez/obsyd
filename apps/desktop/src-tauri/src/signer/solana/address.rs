//! Solana addresses (N04, ADR 0055): the base58 of a 32-byte Ed25519 public key, case-sensitive, stored as written.

use std::fmt;

use crate::vault::{SolanaPublicKey, base58};

/// Base58 of 32 bytes is at most 44 characters.
const LONGEST: usize = 44;

/// Why text is not a Solana address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not base58, or not 32 bytes.
    Format,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SolanaAddress([u8; 32]);

impl SolanaAddress {
    pub fn from_public_key(key: &SolanaPublicKey) -> Self {
        Self(*key.as_bytes())
    }

    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let text = text.trim();
        if text.is_empty() || text.len() > LONGEST {
            return Err(AddressRefusal::Format);
        }
        let bytes = base58::decode(text).ok_or(AddressRefusal::Format)?;
        let key: [u8; 32] = bytes
            .as_slice()
            .try_into()
            .map_err(|_| AddressRefusal::Format)?;
        Ok(Self(key))
    }

    pub fn bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl fmt::Display for SolanaAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&base58::encode(&self.0))
    }
}
