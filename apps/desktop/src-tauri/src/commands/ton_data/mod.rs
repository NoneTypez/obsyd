//! Balances and history of TON wallets (N05, ADR 0056): read from toncenter API v3 through the sidecar and stored in
//! the tables of the other networks (`balances`, `transactions`, network key `ton`). A source that does not answer
//! writes nothing, so the last data stays (D5).

pub mod balances;
pub mod history;
pub mod node;
mod normalize;

pub use node::{TonBalances, TonNode, TonTokenChange, TonTx};
pub use normalize::DECIMALS;

/// The global id of TON mainnet (`masterchainInfo.last.global_id`): an API of the test network (−3) is not the
/// source.
pub const MAINNET_GLOBAL_ID: i64 = -239;

#[cfg(test)]
mod node_tests;
#[cfg(test)]
mod normalize_tests;

/// A stand-in node of a test that never asks TON: every TON question fails as a silent network.
#[cfg(test)]
macro_rules! silent_ton_node {
    ($node:ty) => {
        impl $crate::commands::ton_data::TonNode for $node {
            fn network(&self, _: &str) -> Result<i64, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn ton_balances(
                &self,
                _: &str,
                _: &[String],
                _: &[String],
            ) -> Result<$crate::commands::ton_data::TonBalances, $crate::commands::NodeError> {
                Err($crate::commands::NodeError::Network)
            }

            fn ton_history(
                &self,
                _: &str,
                _: &str,
                _: Option<&str>,
            ) -> Result<$crate::commands::ton_data::node::TonPage, $crate::commands::NodeError>
            {
                Err($crate::commands::NodeError::Network)
            }
        }
    };
}
#[cfg(test)]
pub(crate) use silent_ton_node;
