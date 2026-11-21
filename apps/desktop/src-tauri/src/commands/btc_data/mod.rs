//! Balances and history of Bitcoin wallets (N03, ADR 0054): read from an Esplora API through the sidecar and stored
//! in the tables of the EVM data (`balances`, `transactions`, network key `bitcoin`). A source that does not answer
//! writes nothing, so the last data stays (D5).

pub mod balances;
pub mod history;
pub mod node;
mod normalize;

pub use node::{BitcoinNode, BtcTx};
pub use normalize::DECIMALS;

#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;
