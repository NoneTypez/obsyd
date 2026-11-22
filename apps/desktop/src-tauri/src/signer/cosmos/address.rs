//! Cosmos account addresses (N06, ADR 0057): bech32 with the classic checksum (BIP-173, not segwit: no version) of
//! the 20-byte key hash under the prefix `cosmos`. The lower-case form is the one stored in the database (Q29).

use std::fmt;

use bech32::primitives::decode::CheckedHrpstring;
use bech32::{Bech32, Hrp};

use crate::vault::CosmosKeyHash;

const PREFIX: Hrp = Hrp::parse_unchecked("cosmos");

/// Why text is not a wallet address of the core.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not valid bech32: characters, mixed case, checksum (bech32m too), padding.
    Format,
    /// Valid bech32 of another kind: another prefix (a validator, another chain) or not 20 bytes (a module or
    /// interchain account).
    Kind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct CosmosAddress([u8; 20]);

impl CosmosAddress {
    pub fn from_key_hash(hash: &CosmosKeyHash) -> Self {
        Self(*hash.as_bytes())
    }

    /// Takes either single case; only a `cosmos` account address of 20 bytes is read.
    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let checked =
            CheckedHrpstring::new::<Bech32>(text.trim()).map_err(|_| AddressRefusal::Format)?;
        if checked.hrp() != PREFIX {
            return Err(AddressRefusal::Kind);
        }
        let bytes: Vec<u8> = checked.byte_iter().collect();
        let account: [u8; 20] = bytes.try_into().map_err(|_| AddressRefusal::Kind)?;
        Ok(Self(account))
    }

    /// The 20 bytes of the account: the key hash.
    pub fn account(&self) -> &[u8; 20] {
        &self.0
    }
}

impl fmt::Display for CosmosAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        bech32::encode_lower_to_fmt::<Bech32, _>(f, PREFIX, &self.0).map_err(|_| fmt::Error)
    }
}
