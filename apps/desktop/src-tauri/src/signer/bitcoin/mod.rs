//! The Bitcoin network (N03, ADR 0054): P2WPKH addresses from key hashes. Keys stay in the vault.

mod address;
mod deposit;

pub use address::{AddressRefusal, BitcoinAddress};
pub use deposit::deposit_form;

/// `wallets.chain_key` of every Bitcoin wallet, and the network key of its balances and history.
pub const CHAIN_KEY: &str = "bitcoin";

#[cfg(test)]
mod tests;
