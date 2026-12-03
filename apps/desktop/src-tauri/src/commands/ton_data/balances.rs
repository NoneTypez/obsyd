//! TON balances (N05, ADR 0056): the API must be mainnet (its global id), then every wallet's nanotons and the units
//! of each listed jetton, 50 wallets a question (two requests: `accountStates` and `jetton/wallets` per master); a
//! source answers whole or not at all. TON is always written (every wallet gets a time, an undeployed wallet too), a
//! jetton only when held or held before, as on EVM.

use super::{DECIMALS, MAINNET_GLOBAL_ID, TonBalances};
use crate::commands::evm_data::{Token, tokens_of};
use crate::commands::net::Source;
use crate::commands::tokens::{FoundNode, Others};
use crate::db::{BalanceUpdate, Wallet};
use crate::signer::ton::TonAddress;

/// Wallets per `ton.balances` question.
pub const CHUNK: usize = 50;

/// The raw form the API is asked with; `None` for text that is not a TON address (never stored).
fn raw(address: &str) -> Option<String> {
    TonAddress::parse(address).ok().map(|a| a.raw())
}

/// The listed masters in raw form; a list entry that is not an address is a broken build, so none is asked.
pub fn masters(tokens: &[Token]) -> Option<Vec<String>> {
    tokens.iter().map(|t| raw(&t.address)).collect()
}

/// Every chunk's answer, in order, and every wallet's jettons outside the list (N09); `None` when the API is not
/// mainnet or did not answer whole.
pub fn ask(
    node: &dyn FoundNode,
    source: &Source,
    wallets: &[Wallet],
) -> Option<(Vec<TonBalances>, Others)> {
    if node.network(&source.rpc_url).ok()? != MAINNET_GLOBAL_ID {
        return None;
    }
    let masters = masters(tokens_of(&source.network_key()))?;
    let mut listed = Vec::new();
    let mut others = Vec::new();
    for chunk in wallets.chunks(CHUNK) {
        let addresses: Option<Vec<String>> = chunk.iter().map(|w| raw(&w.address)).collect();
        let (answer, found) = node
            .ton_found(&source.rpc_url, &addresses?, &masters)
            .ok()?;
        listed.push(answer);
        others.extend(found);
    }
    Some((listed, others))
}

/// The rows of the answers: TON of every wallet kept at zero, each listed jetton written when held or held before.
pub fn updates(source: &Source, wallets: &[Wallet], answers: &[TonBalances]) -> Vec<BalanceUpdate> {
    let key = source.network_key();
    let tokens = tokens_of(&key);
    let native = answers.iter().flat_map(|a| a.native.iter());
    let held = answers.iter().flat_map(|a| a.tokens.iter());
    let mut rows = Vec::new();
    for ((wallet, nanotons), held) in wallets.iter().zip(native).zip(held) {
        let row = |asset: &str, amount: u128, decimals: u32, keep_zero: bool| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: key.clone(),
            asset: asset.to_owned(),
            amount_raw: amount.to_string(),
            decimals,
            keep_zero,
        };
        rows.push(row(&source.symbol, *nanotons, DECIMALS, true));
        for (token, units) in tokens.iter().zip(held) {
            rows.push(row(&token.symbol, *units, token.decimals, false));
        }
    }
    rows
}
