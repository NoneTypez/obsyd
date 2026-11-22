//! The Cosmos Hub (N06, ADR 0057): account addresses from key hashes. Keys stay in the vault.

mod address;

pub use address::{AddressRefusal, CosmosAddress};

/// `wallets.chain_key` of every Cosmos wallet, and the network key of its balances and history.
pub const CHAIN_KEY: &str = "cosmos";

#[cfg(test)]
mod tests;
