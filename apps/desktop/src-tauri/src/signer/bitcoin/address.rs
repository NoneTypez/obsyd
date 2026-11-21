//! Bitcoin addresses (N03, ADR 0054): P2WPKH only, segwit version 0 with a 20-byte program, in bech32 under the
//! mainnet prefix `bc` (BIP-173, BIP-84). The lower-case form is the one stored in the database (Q29).

use std::fmt;

use bech32::Fe32;
use bech32::hrp::BC;
use bech32::segwit;

use crate::vault::BitcoinKeyHash;

/// Why text is not a wallet address of the core.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddressRefusal {
    /// Not a valid segwit address (BIP-173/350): characters, case, checksum, length, padding.
    Format,
    /// A valid address of another kind: the test network, P2WSH, Taproot or a later version.
    Kind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct BitcoinAddress([u8; 20]);

impl BitcoinAddress {
    pub fn from_key_hash(hash: &BitcoinKeyHash) -> Self {
        Self(*hash.as_bytes())
    }

    /// Takes either single case; only a mainnet P2WPKH address is read.
    pub fn parse(text: &str) -> Result<Self, AddressRefusal> {
        let (hrp, version, program) =
            segwit::decode(text.trim()).map_err(|_| AddressRefusal::Format)?;
        if hrp != BC || version != Fe32::Q {
            return Err(AddressRefusal::Kind);
        }
        let program: [u8; 20] = program.try_into().map_err(|_| AddressRefusal::Kind)?;
        Ok(Self(program))
    }

    /// The witness program: the key hash.
    pub fn program(&self) -> &[u8; 20] {
        &self.0
    }
}

impl fmt::Display for BitcoinAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        segwit::encode_lower_to_fmt_unchecked(f, BC, Fe32::Q, &self.0)
    }
}
