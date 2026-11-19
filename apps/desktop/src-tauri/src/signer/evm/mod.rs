//! The EVM network (N01, ADR 0036): addresses from public keys. Keys stay in the vault.

mod address;

pub use address::{AddressRefusal, EvmAddress};

/// `wallets.chain_key` of every EVM wallet: one address serves every EVM chain.
pub const CHAIN_KEY: &str = "evm";

#[cfg(test)]
mod tests;
