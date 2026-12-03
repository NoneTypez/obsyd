//! Sui balances (N07, ADR 0058): the service must be Sui mainnet (its chain identifier), then SUI and the listed coins
//! of every wallet, 50 wallets a question (the sidecar cuts them into requests below the service's payload limit); a
//! source answers whole or not at all. SUI is always written (every wallet gets a time), a coin only when held or held
//! before, as on EVM.

use super::{DECIMALS, MAINNET_CHAIN, SuiBalances};
use crate::commands::evm_data::tokens_of;
use crate::commands::net::Source;
use crate::commands::tokens::{FoundNode, Others};
use crate::db::{BalanceUpdate, Wallet};

/// Wallets per `sui.balances` question.
pub const CHUNK: usize = 50;

/// Every chunk's answer, in order, and every wallet's coins outside the list (N09); `None` when the service is not
/// mainnet or did not answer whole.
pub fn ask(
    node: &dyn FoundNode,
    source: &Source,
    wallets: &[Wallet],
) -> Option<(Vec<SuiBalances>, Others)> {
    if node.sui_network(&source.rpc_url).ok()? != MAINNET_CHAIN {
        return None;
    }
    let coins: Vec<String> = tokens_of(&source.network_key())
        .iter()
        .map(|t| t.address.clone())
        .collect();
    let mut listed = Vec::new();
    let mut others = Vec::new();
    for chunk in wallets.chunks(CHUNK) {
        let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
        let (answer, found) = node.sui_found(&source.rpc_url, &addresses, &coins).ok()?;
        listed.push(answer);
        others.extend(found);
    }
    Some((listed, others))
}

/// The rows of the answers: SUI of every wallet kept at zero, each listed coin written when held or held before.
pub fn updates(source: &Source, wallets: &[Wallet], answers: &[SuiBalances]) -> Vec<BalanceUpdate> {
    let key = source.network_key();
    let tokens = tokens_of(&key);
    let native = answers.iter().flat_map(|a| a.sui.iter());
    let held = answers.iter().flat_map(|a| a.coins.iter());
    let mut rows = Vec::new();
    for ((wallet, mist), held) in wallets.iter().zip(native).zip(held) {
        let row = |asset: &str, amount: u128, decimals: u32, keep_zero: bool| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: key.clone(),
            asset: asset.to_owned(),
            amount_raw: amount.to_string(),
            decimals,
            keep_zero,
        };
        rows.push(row(&source.symbol, *mist, DECIMALS, true));
        for (token, units) in tokens.iter().zip(held) {
            rows.push(row(&token.symbol, *units, token.decimals, false));
        }
    }
    rows
}
