//! Refreshing balances (N02, ADR 0038): each source is checked by its chain id, then read in chunks of wallets; the
//! native coin is always written (every wallet gets a time), a token only when held or held before. The sources
//! are asked at the same time (D02, ADR 0048) and a source that does not answer whole writes nothing. A Bitcoin
//! source (N03, ADR 0054) reads the Bitcoin wallets, a Solana node (N04, ADR 0055) the Solana wallets, a toncenter
//! API (N05, ADR 0056) the TON wallets, a Cosmos SDK REST node (N06, ADR 0057) the Cosmos wallets and the Sui GraphQL
//! service (N07, ADR 0058) the Sui wallets in the same round.

use std::thread;

use super::tokens::tokens_of;
use super::{
    BalancesReply, DataError, DataNode, EvmDataNode, Outcome, RefreshReport, from_db, of_chain,
    open_database, selected_wallets,
};
use crate::commands::VaultHandle;
use crate::commands::btc_data::balances as btc;
use crate::commands::cosmos_data::balances as atom;
use crate::commands::net::{Source, SourceKind};
use crate::commands::sol_data::balances as sol;
use crate::commands::sui_data::balances as sui;
use crate::commands::ton_data::balances as ton;
use crate::db::{BalanceUpdate, Balances, Database, Wallet};
use crate::signer::{bitcoin, cosmos, evm, solana, sui as sui_chain, ton as ton_chain};

/// The wallets of each kind of source.
struct Selected {
    evm: Vec<Wallet>,
    bitcoin: Vec<Wallet>,
    solana: Vec<Wallet>,
    ton: Vec<Wallet>,
    cosmos: Vec<Wallet>,
    sui: Vec<Wallet>,
}

impl Selected {
    fn of(&self, kind: SourceKind) -> &[Wallet] {
        match kind {
            SourceKind::Evm => &self.evm,
            SourceKind::Bitcoin => &self.bitcoin,
            SourceKind::Solana => &self.solana,
            SourceKind::Ton => &self.ton,
            SourceKind::Cosmos => &self.cosmos,
            SourceKind::Sui => &self.sui,
        }
    }
}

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
    node: &dyn EvmDataNode,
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

/// The rows one source answered with; `None` when it did not answer whole.
fn ask_rows(
    node: &dyn DataNode,
    source: &Source,
    wallets: &[Wallet],
) -> Option<Vec<BalanceUpdate>> {
    match source.kind {
        SourceKind::Evm => {
            let replies = ask_source(node, source, wallets)?;
            let chunks = wallets.chunks(CHUNK).zip(replies);
            Some(
                chunks
                    .flat_map(|(chunk, reply)| updates(source, chunk, reply))
                    .collect(),
            )
        }
        SourceKind::Bitcoin => {
            let totals = btc::ask(node, source, wallets)?;
            Some(btc::updates(source, wallets, &totals))
        }
        SourceKind::Solana => {
            let answers = sol::ask(node, source, wallets)?;
            Some(sol::updates(source, wallets, &answers))
        }
        SourceKind::Ton => {
            let answers = ton::ask(node, source, wallets)?;
            Some(ton::updates(source, wallets, &answers))
        }
        SourceKind::Cosmos => {
            let amounts = atom::ask(node, source, wallets)?;
            Some(atom::updates(source, wallets, &amounts))
        }
        SourceKind::Sui => {
            let answers = sui::ask(node, source, wallets)?;
            Some(sui::updates(source, wallets, &answers))
        }
    }
}

/// Every source with wallets of its kind at the same time (D02, ADR 0048): a silent network does not hold the
/// others. A source without such wallets is not asked (`Some` of no rows).
fn ask_all(
    node: &dyn DataNode,
    sources: &[Source],
    selected: &Selected,
) -> Vec<Option<Vec<BalanceUpdate>>> {
    thread::scope(|scope| {
        let asks: Vec<_> = sources
            .iter()
            .map(|source| {
                let wallets = selected.of(source.kind);
                scope.spawn(move || {
                    if wallets.is_empty() {
                        return Some(Vec::new());
                    }
                    ask_rows(node, source, wallets)
                })
            })
            .collect();
        asks.into_iter()
            .map(|ask| ask.join().unwrap_or(None))
            .collect()
    })
}

fn refresh(
    database: &Database,
    node: &dyn DataNode,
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
    let selected = Selected {
        evm: of_chain(&wallets, evm::CHAIN_KEY),
        bitcoin: of_chain(&wallets, bitcoin::CHAIN_KEY),
        solana: of_chain(&wallets, solana::CHAIN_KEY),
        ton: of_chain(&wallets, ton_chain::CHAIN_KEY),
        cosmos: of_chain(&wallets, cosmos::CHAIN_KEY),
        sui: of_chain(&wallets, sui_chain::CHAIN_KEY),
    };
    // The answers are written one source after another, in the order of the sources.
    for (source, answer) in sources.iter().zip(ask_all(node, sources, &selected)) {
        let Some(rows) = answer else {
            report.failed.push(source.name.clone());
            continue;
        };
        let count = Balances::new(database.clone())
            .write(&rows, now)
            .map_err(from_db)?;
        report.written += u32::try_from(count).unwrap_or(u32::MAX);
    }
    Ok(report)
}

/// Reads every source for the wallets (every wallet when `wallet_ids` is `None`) and stores what answered.
pub fn refresh_balances_with(
    vault: &VaultHandle,
    node: &dyn DataNode,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Outcome<RefreshReport> {
    let (database, events) = open_database(vault);
    let report = database.and_then(|db| refresh(&db, node, sources, wallet_ids, now));
    (report, events)
}
