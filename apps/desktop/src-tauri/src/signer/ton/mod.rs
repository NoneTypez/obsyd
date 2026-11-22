//! The TON network (N05, ADR 0056): a wallet is a contract (W5R1) whose address is the hash of its StateInit, which
//! the vault computes from the public key. Keys stay in the vault.

mod address;

pub use address::{AddressRefusal, TonAddress};
#[cfg(test)]
use address::crc16;

/// `wallets.chain_key` of every TON wallet, and the network key of its balances and history.
pub const CHAIN_KEY: &str = "ton";

#[cfg(test)]
mod tests;
