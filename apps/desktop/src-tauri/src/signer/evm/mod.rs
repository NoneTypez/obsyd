//! The EVM network (N01, ADR 0036): addresses from public keys; transactions to sign (RN01a, ADR 0051). Keys stay
//! in the vault.

mod address;
pub mod message;
mod rlp;
pub mod tx;

pub use address::{AddressRefusal, EvmAddress};

/// `wallets.chain_key` of every EVM wallet: one address serves every EVM chain.
pub const CHAIN_KEY: &str = "evm";

#[cfg(test)]
mod tests;
#[cfg(test)]
pub(crate) mod tests_message;
#[cfg(test)]
pub(crate) mod tests_tx;
