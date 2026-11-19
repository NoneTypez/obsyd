//! Refreshing balances (N02, ADR 0038): each source is checked by its chain id, then read in chunks of wallets; the
//! native coin is always written (every wallet gets a time), a token only when held or held before.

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

/// Reads one source; `Ok(false)` when it did not answer (what it wrote before stays).
fn read_source(
    database: &Database,
    node: &dyn EvmDataNode,
    source: &Source,
    wallets: &[Wallet],
    now: &str,
    written: &mut u32,
) -> Result<bool, DataError> {
    if node.chain_id(&source.rpc_url) != Ok(source.chain_id) {
        return Ok(false);
    }
    let tokens: Vec<String> = tokens_of(&source.network_key())
        .iter()
        .map(|t| t.address.clone())
        .collect();
    for chunk in wallets.chunks(CHUNK) {
        let addresses: Vec<String> = chunk.iter().map(|w| w.address.clone()).collect();
        let Ok(reply) = node.balances(&source.rpc_url, &addresses, &tokens) else {
            return Ok(false);
        };
        let count = Balances::new(database.clone())
            .write(&updates(source, chunk, reply), now)
            .map_err(from_db)?;
        *written += u32::try_from(count).unwrap_or(u32::MAX);
    }
    Ok(true)
}

fn refresh(
    database: &Database,
    node: &dyn EvmDataNode,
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
    for source in sources {
        if !read_source(database, node, source, &wallets, now, &mut report.written)? {
            report.failed.push(source.name.clone());
        }
    }
    Ok(report)
}

/// Reads every source for the wallets (all EVM wallets when `wallet_ids` is `None`) and stores what answered.
pub fn refresh_balances_with(
    vault: &VaultHandle,
    node: &dyn EvmDataNode,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Outcome<RefreshReport> {
    let (database, events) = open_database(vault);
    let report = database.and_then(|db| refresh(&db, node, sources, wallet_ids, now));
    (report, events)
}
