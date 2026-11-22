//! Sui addresses (N07, ADR 0058): `0x` and 64 hex digits of the 32-byte account. The lower-case form is the one
//! stored in the database and the one Sui APIs answer with.

use std::fmt;

use crate::vault::SuiPublicKey;

/// Why text is not a Sui wallet address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not `0x` and exactly 64 hex digits (short forms like `0x2` name system objects, not wallets).
    Format,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SuiAddress([u8; 32]);

impl SuiAddress {
    pub fn from_public_key(key: &SuiPublicKey) -> Self {
        Self(*key.account().as_bytes())
    }

    /// `0x` and 64 hex digits of either case, spaces around ignored.
    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let digits = text
            .trim()
            .strip_prefix("0x")
            .filter(|digits| digits.len() == 64 && digits.bytes().all(|b| b.is_ascii_hexdigit()))
            .ok_or(AddressRefusal::Format)?;
        let mut account = [0u8; 32];
        for (at, byte) in account.iter_mut().enumerate() {
            *byte = u8::from_str_radix(&digits[at * 2..at * 2 + 2], 16)
                .map_err(|_| AddressRefusal::Format)?;
        }
        Ok(Self(account))
    }

    pub fn bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl fmt::Display for SuiAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("0x")?;
        for byte in self.0 {
            write!(f, "{byte:02x}")?;
        }
        Ok(())
    }
}
