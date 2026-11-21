//! EVM addresses (N01, ADR 0036): the last 20 bytes of Keccak-256 of the public key, written in the EIP-55
//! checksum form — the one canonical form stored in the database (Q29).

use std::fmt;

use sha3::{Digest, Keccak256};

use crate::vault::EvmPublicKey;

/// Why text is not an EVM address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not `0x` and 40 hexadecimal digits.
    Format,
    /// Mixed case that does not match the EIP-55 checksum.
    Checksum,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct EvmAddress([u8; 20]);

impl EvmAddress {
    /// `keccak256(x ‖ y)[12..]`: the public key without its `04` prefix.
    pub fn from_public_key(key: &EvmPublicKey) -> Self {
        let digest = Keccak256::digest(&key.as_bytes()[1..]);
        let mut bytes = [0u8; 20];
        bytes.copy_from_slice(&digest[12..]);
        Self(bytes)
    }

    /// Takes any case; mixed case must carry a valid EIP-55 checksum.
    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let body = text
            .trim()
            .strip_prefix("0x")
            .ok_or(AddressRefusal::Format)?;
        if body.len() != 40 || !body.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Err(AddressRefusal::Format);
        }
        let mut bytes = [0u8; 20];
        for (at, byte) in bytes.iter_mut().enumerate() {
            *byte = u8::from_str_radix(&body[at * 2..at * 2 + 2], 16)
                .map_err(|_| AddressRefusal::Format)?;
        }
        let address = Self(bytes);
        let single_case = body == body.to_ascii_lowercase() || body == body.to_ascii_uppercase();
        if single_case || address.checksummed()[2..] == *body {
            Ok(address)
        } else {
            Err(AddressRefusal::Checksum)
        }
    }

    pub fn from_bytes(bytes: [u8; 20]) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; 20] {
        &self.0
    }

    /// EIP-55: a letter is upper case when the matching nibble of Keccak-256 of the lower-case hex is 8 or more.
    fn checksummed(&self) -> String {
        let lower: String = self.0.iter().map(|byte| format!("{byte:02x}")).collect();
        let hash = Keccak256::digest(lower.as_bytes());
        let body: String = lower
            .chars()
            .enumerate()
            .map(|(at, digit)| {
                let nibble = (hash[at / 2] >> if at % 2 == 0 { 4 } else { 0 }) & 0x0f;
                if nibble >= 8 {
                    digit.to_ascii_uppercase()
                } else {
                    digit
                }
            })
            .collect();
        format!("0x{body}")
    }
}

impl fmt::Display for EvmAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.checksummed())
    }
}
