//! Balances and history of Cosmos Hub wallets (N06, ADR 0057): read from a Cosmos SDK REST node through the sidecar and
//! stored in the tables of the other networks (`balances`, `transactions`, network key `cosmos`). A source that does
//! not answer writes nothing, so the last data stays (D5).

pub mod balances;
pub mod history;
pub mod node;
mod normalize;

pub use node::{CosmosNode, CosmosTx, Feed};
pub use normalize::DECIMALS;

/// The chain id of the Cosmos Hub (`node_info.default_node_info.network`): a node of a test network or of another
/// chain is not the source.
pub const MAINNET_CHAIN_ID: &str = "cosmoshub-4";

#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;

/// A stand-in node of a test that never asks the Cosmos Hub: every Cosmos question fails as a silent network.
#[cfg(test)]
macro_rules! silent_cosmos_node {
    ($node:ty) => {
        impl $crate::commands::cosmos_data::CosmosNode for $node {
            fn cosmos_network(&self, _: &str) -> Result<String, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn cosmos_balances(
                &self,
                _: &str,
                _: &[String],
            ) -> Result<Vec<u128>, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn cosmos_history(
                &self,
                _: &str,
                _: &str,
                _: $crate::commands::cosmos_data::Feed,
                _: u32,
            ) -> Result<$crate::commands::cosmos_data::node::CosmosPage, $crate::commands::NodeError>
            {
                Err($crate::commands::NodeError::Network)
            }
        }
    };
}
#[cfg(test)]
pub(crate) use silent_cosmos_node;
