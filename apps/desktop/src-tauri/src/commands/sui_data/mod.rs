//! Balances and history of Sui wallets (N07, ADR 0058): read from the Sui GraphQL service through the sidecar and
//! stored in the tables of the other networks (`balances`, `transactions`, network key `sui`). A source that does not
//! answer writes nothing, so the last data stays (D5).

pub mod balances;
pub mod history;
pub mod node;
mod normalize;

pub use node::{SuiBalances, SuiNode, SuiTx};
pub use normalize::DECIMALS;

/// The chain identifier of Sui mainnet (the base58 digest of its genesis checkpoint; `35834a8a` is its first four
/// bytes): a service of testnet or devnet is not the source.
pub const MAINNET_CHAIN: &str = "4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S";

#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;

/// A stand-in node of a test that never asks Sui: every Sui question fails as a silent network.
#[cfg(test)]
macro_rules! silent_sui_node {
    ($node:ty) => {
        impl $crate::commands::sui_data::SuiNode for $node {
            fn sui_network(&self, _: &str) -> Result<String, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn sui_balances(
                &self,
                _: &str,
                _: &[String],
                _: &[String],
            ) -> Result<$crate::commands::sui_data::SuiBalances, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn sui_history(
                &self,
                _: &str,
                _: &str,
                _: &[String],
                _: Option<&str>,
            ) -> Result<$crate::commands::sui_data::node::SuiPage, $crate::commands::NodeError>
            {
                Err($crate::commands::NodeError::Network)
            }
        }
    };
}
#[cfg(test)]
pub(crate) use silent_sui_node;
