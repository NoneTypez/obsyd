//! The Sui network (N07, ADR 0058): an address is `0x` and the hex of BLAKE2b-256 of the scheme flag and the public
//! key, computed in the vault. Keys stay in the vault.

mod address;

pub use address::{AddressRefusal, SuiAddress};

/// `wallets.chain_key` of every Sui wallet, and the network key of its balances and history.
pub const CHAIN_KEY: &str = "sui";

#[cfg(test)]
mod tests;
