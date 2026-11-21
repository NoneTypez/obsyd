//! Balances and history of Solana wallets (N04, ADR 0055): read from a JSON-RPC node through the sidecar and
//! stored in the tables of the other networks (`balances`, `transactions`, network key `solana`). A source that does
//! not answer writes nothing, so the last data stays (D5).

pub mod balances;
pub mod history;
pub mod node;
mod normalize;

pub use node::{SolBalances, SolTokenChange, SolTx, SolanaNode};
pub use normalize::DECIMALS;

/// The genesis hash of Solana mainnet: a node of another cluster (devnet, testnet) is not the source.
pub const MAINNET_GENESIS: &str = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;
