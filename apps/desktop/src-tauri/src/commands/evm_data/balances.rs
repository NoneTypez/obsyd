//! Refreshing balances (N02, ADR 0038): each source is checked by its chain id, then read in chunks of wallets; the
//! native coin is always written (every wallet gets a time), a token only when held or held before. The sources
//! are asked at the same time (D02, ADR 0048) and a source that does not answer whole writes nothing.

use std::thread;

use super::tokens::tokens_of;
use super::{
    BalancesReply, DataError, EvmDataNode, Outcome, RefreshReport, from_db, open_database,
    selected_wallets,
};
use crate::commands::VaultHandle;
use crate::commands::net::Source;
use crate::db::{BalanceUpdate, Balances, Database, Wallet};

/// Wallets per `evm.balances` call (the sidecar takes at most 200).
const CHUNK: usize = 200;
const NATIVE_DECIMALS: u32 = 18;

fn updates(source: &Source, wallets: &[Wallet], reply: BalancesReply) -> Vec<BalanceUpdate> {
    let key = source.network_key();
    let tokens = tokens_of(&key);
    let mut updates = Vec::new();
    for ((wallet, native), held) in wallets.iter().zip(reply.native).zip(reply.tokens) {
        let update = |asset: &str, amount: String, decimals: u32, keep_zero: bool| BalanceUpdate {
            wallet_id: wallet.id.clone(),
            chain_key: key.clone(),
            asset: asset.to_owned(),
            amount_raw: amount,
            decimals,
            keep_zero,
        };
        if let Some(amount) = native {
            updates.push(update(&source.symbol, amount, NATIVE_DECIMALS, true));
        }
        for (token, amount) in tokens.iter().zip(held) {
            if let Some(amount) = amount {
                updates.push(update(&token.symbol, amount, token.decimals, false));
            }
        }
    }
    updates
}

/// Asks one source for every chunk of wallets; `None` when it did not answer (what it wrote before stays).
fn ask_source(
    node: &(dyn EvmDataNode + Sync),
    source: &Source,
    wallets: &[Wallet],
) -> Option<Vec<BalancesReply>> {
    if node.chain_id(&source.rpc_url) != Ok(source.chain_id) {
        return None;
    }
    let tokens: Vec<String> = tokens_of(&source.network_key())
        .iter()
        .map(|t| t.address.clone())
        .collect();
    wallets
        .chunks(CHUNK)
        .map(|chunk| {
            let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
            node.balances(&source.rpc_url, &addresses, &tokens).ok()
        })
        .collect()
}

/// Every source at the same time (D02, ADR 0048): a silent network does not hold the others.
fn ask_all(
    node: &(dyn EvmDataNode + Sync),
    sources: &[Source],
    wallets: &[Wallet],
) -> Vec<Option<Vec<BalancesReply>>> {
    thread::scope(|scope| {
        let asks: Vec<_> = sources
            .iter()
            .map(|source| scope.spawn(move || ask_source(node, source, wallets)))
            .collect();
        asks.into_iter()
            .map(|ask| ask.join().unwrap_or(None))
            .collect()
    })
}

fn refresh(
    database: &Database,
    node: &(dyn EvmDataNode + Sync),
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Result<RefreshReport, DataError> {
    let wallets = selected_wallets(database, wallet_ids)?;
    let mut report = RefreshReport {
        written: 0,
        failed: Vec::new(),
    };
    if wallets.is_empty() {
        return Ok(report);
    }
    // The answers are written one source after another, in the order of the sources.
    for (source, answer) in sources.iter().zip(ask_all(node, sources, &wallets)) {
        let Some(replies) = answer else {
            report.failed.push(source.name.clone());
            continue;
        };
        for (chunk, reply) in wallets.chunks(CHUNK).zip(replies) {
            let count = Balances::new(database.clone())
                .write(&updates(source, chunk, reply), now)
                .map_err(from_db)?;
            report.written += u32::try_from(count).unwrap_or(u32::MAX);
        }
    }
    Ok(report)
}

/// Reads every source for the wallets (all EVM wallets when `wallet_ids` is `None`) and stores what answered.
pub fn refresh_balances_with(
    vault: &VaultHandle,
    node: &(dyn EvmDataNode + Sync),
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Outcome<RefreshReport> {
    let (database, events) = open_database(vault);
    let report = database.and_then(|db| refresh(&db, node, sources, wallet_ids, now));
    (report, events)
}
