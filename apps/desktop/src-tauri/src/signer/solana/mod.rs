//! The Solana network (N04, ADR 0055): addresses are the base58 of Ed25519 public keys. Keys stay in the vault.

mod address;

pub use address::{AddressRefusal, SolanaAddress};

/// `wallets.chain_key` of every Solana wallet, and the network key of its balances and history.
pub const CHAIN_KEY: &str = "solana";

#[cfg(test)]
mod tests;
