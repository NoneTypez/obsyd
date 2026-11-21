//! Solana balances (N04, ADR 0055): the node must be mainnet (its genesis hash), then every wallet's lamports and
//! the units of each listed mint, 25 wallets a question; a source answers whole or not at all. SOL is always written
//! (every wallet gets a time), a token only when held or held before, as on EVM.

use super::{DECIMALS, MAINNET_GENESIS, SolBalances, SolanaNode};
use crate::commands::evm_data::tokens_of;
use crate::commands::net::Source;
use crate::db::{BalanceUpdate, Wallet};

/// Wallets per `sol.balances` question: one `getMultipleAccounts` and three batches of token questions.
pub const CHUNK: usize = 25;

/// Every chunk's answer, in order; `None` when the node is not mainnet or did not answer whole.
pub fn ask(node: &dyn SolanaNode, source: &Source, wallets: &[Wallet]) -> Option<Vec<SolBalances>> {
    if node.genesis(&source.rpc_url).ok()? != MAINNET_GENESIS {
        return None;
    }
    let mints: Vec<String> = tokens_of(&source.network_key())
        .iter()
        .map(|t| t.address.clone())
        .collect();
    wallets
        .chunks(CHUNK)
        .map(|chunk| {
            let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
            node.sol_balances(&source.rpc_url, &addresses, &mints).ok()
        })
        .collect()
}

/// The rows of the answers: SOL of every wallet kept at zero, each listed token written when held or held before.
pub fn updates(source: &Source, wallets: &[Wallet], answers: &[SolBalances]) -> Vec<BalanceUpdate> {
    let key = source.network_key();
    let tokens = tokens_of(&key);
    let native = answers.iter().flat_map(|a| a.native.iter());
    let held = answers.iter().flat_map(|a| a.tokens.iter());
    let mut rows = Vec::new();
    for ((wallet, lamports), held) in wallets.iter().zip(native).zip(held) {
        let row = |asset: &str, amount: u64, decimals: u32, keep_zero: bool| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: key.clone(),
            asset: asset.to_owned(),
            amount_raw: amount.to_string(),
            decimals,
            keep_zero,
        };
        rows.push(row(&source.symbol, *lamports, DECIMALS, true));
        for (token, units) in tokens.iter().zip(held) {
            rows.push(row(&token.symbol, *units, token.decimals, false));
        }
    }
    rows
}
